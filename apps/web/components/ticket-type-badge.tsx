import { Bug, Lightbulb, SquareCheck } from "lucide-react";

const ticketTypes = {
  bug: {
    label: "バグ",
    Icon: Bug,
    colors: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
  },
  task: {
    label: "タスク",
    Icon: SquareCheck,
    colors: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  },
  proposal: {
    label: "提案",
    Icon: Lightbulb,
    colors: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
} as const;

export const ticketTypeChoices = Object.keys(ticketTypes);

function ticketType(type: string) {
  return Object.hasOwn(ticketTypes, type)
    ? ticketTypes[type as keyof typeof ticketTypes]
    : ticketTypes.task;
}

export function ticketTypeLabel(type: string) {
  return ticketType(type).label;
}

export function TicketTypeBadge({ type }: { type: string }) {
  const { label, Icon, colors } = ticketType(type);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5 leading-5 ${colors}`}
    >
      <Icon aria-hidden className="size-4" />
      {label}
    </span>
  );
}
