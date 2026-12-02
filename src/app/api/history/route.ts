import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { handleApiError, optDate, optEnum, optId, queryFilter, requireRoles } from "@/lib/api";
import { ROLES } from "@/lib/rbac";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

// GET history logs (avec filtres et pagination serveur)
export async function GET(request: NextRequest) {
  try {
    const auth = await requireRoles(ROLES.WRITE);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const entity = queryFilter(searchParams.get("entity"));
    const search = queryFilter(searchParams.get("search"));
    // Correctif : ?page=abc donnait NaN → erreur Prisma (500).
    const pageRaw = parseInt(searchParams.get("page") || "1", 10);
    const page = Number.isInteger(pageRaw) ? Math.min(Math.max(pageRaw, 1), 100000) : 1;

    // Filtres serveur : action, auteur, période (?from=&to=, dates ISO ; "to" inclus jusqu'à 23:59:59)
    const action = optEnum(queryFilter(searchParams.get("action")), ["create", "update", "delete"] as const, "Action");
    const userId = optId(searchParams.get("userId"), "Utilisateur");
    const fromRaw = searchParams.get("from");
    const toRaw = searchParams.get("to");
    const from = optDate(fromRaw, "Date de début");
    const to = optDate(toRaw, "Date de fin");
    const pageSizeRaw = parseInt(searchParams.get("pageSize") || "", 10);
    const pageSize = Number.isInteger(pageSizeRaw) ? Math.min(Math.max(pageSizeRaw, 10), 200) : PAGE_SIZE;

    const where: Prisma.HistoryLogWhereInput = {};
    if (entity) where.entity = entity;
    if (action) where.action = action;
    if (userId) where.userId = userId;
    if (from || to) {
      where.createdAt = {
        ...(from ? { gte: from } : {}),
        ...(to ? { lte: toRaw && toRaw.length <= 10 ? new Date(to.getTime() + 86_399_999) : to } : {}),
      };
    }
    if (search) {
      where.OR = [
        { details: { contains: search, mode: "insensitive" } },
        { user: { name: { contains: search, mode: "insensitive" } } },
        { action: { contains: search } },
      ];
    }

    const [logs, total] = await Promise.all([
      prisma.historyLog.findMany({
        where,
        include: {
          user: {
            select: { id: true, name: true, email: true },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.historyLog.count({ where }),
    ]);

    return NextResponse.json({
      logs,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    });
  } catch (error) {
    return handleApiError(error, "GET /api/history", "Erreur lors de la récupération de l'historique");
  }
}
