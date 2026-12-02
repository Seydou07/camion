/**
 * Bibliothèque de composants de l'application.
 * Toujours importer depuis "@/components/ui".
 */
export {
  Button,
  Input,
  Textarea,
  Field,
  Checkbox,
  Switch,
  Card,
  CardHeader,
  Badge,
  Skeleton,
  EmptyState,
  Divider,
} from "./primitives";
export type { ButtonVariant, ButtonSize, BadgeTone } from "./primitives";

export { Select, MultiSelect, NativeSelect } from "./select";
export type { SelectOption } from "./select";

export { Modal, ModalActions, Drawer, ConfirmModal } from "./overlay";

export {
  PageHeader,
  StatCard,
  SearchInput,
  Toolbar,
  SegmentedControl,
  Tabs,
  DetailList,
  Section,
  SummaryRow,
  Progress,
  TableCard,
  DataTable,
  Pagination,
  usePagination,
  FileDrop,
  toPendingFiles,
} from "./data";
export type { Column, DetailItem, PendingFile } from "./data";

export { Toast, ToastProvider, useToast } from "./toast";
export type { ToastType } from "./toast";
