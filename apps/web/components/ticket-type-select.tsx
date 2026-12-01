import { Bug, SquareCheck } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";

export function TicketTypeSelect({
  id,
  name,
  defaultValue,
}: {
  id: string;
  name: string;
  defaultValue: string;
}) {
  return (
    <Select name={name} defaultValue={defaultValue}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="bug">
          <span className="inline-flex items-center gap-1.5 rounded-sm bg-red-100 px-2 py-0.5 text-red-800 dark:bg-red-950 dark:text-red-200">
            <Bug aria-hidden className="size-4" /> バグ
          </span>
        </SelectItem>
        <SelectItem value="task">
          <span className="inline-flex items-center gap-1.5 rounded-sm bg-blue-100 px-2 py-0.5 text-blue-800 dark:bg-blue-950 dark:text-blue-200">
            <SquareCheck aria-hidden className="size-4" /> タスク
          </span>
        </SelectItem>
      </SelectContent>
    </Select>
  );
}
