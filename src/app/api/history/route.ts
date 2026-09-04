import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasRole } from "@/lib/rbac";

const PAGE_SIZE = 50;

// GET history logs (avec filtres et pagination serveur)
export async function GET(request: NextRequest) {
  try {
    const permitted = await hasRole(["admin", "gestionnaire"]);
    if (!permitted.ok) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const entity = searchParams.get("entity");
    const search = searchParams.get("search");
    const page = Math.max(parseInt(searchParams.get("page") || "1"), 1);

    const where: Record<string, unknown> = {};
    if (entity && entity !== "all") {
      where.entity = entity;
    }
    if (search) {
      where.OR = [
        { details: { contains: search } },
        { user: { name: { contains: search } } },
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
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      prisma.historyLog.count({ where }),
    ]);

    return NextResponse.json({ logs, total, page, pageSize: PAGE_SIZE });
  } catch (error) {
    console.error("Erreur GET /api/history:", error);
    return NextResponse.json(
      { error: "Erreur lors de la récupération de l'historique" },
      { status: 500 }
    );
  }
}
