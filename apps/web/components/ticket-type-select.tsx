import { TicketTypeBadge, ticketTypeChoices } from "./ticket-type-badge";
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
  required,
  popupClassName,
  projectDefaultValue,
}: {
  id: string;
  name: string;
  defaultValue: string;
  required?: boolean;
  popupClassName?: string;
  projectDefaultValue?: string;
}) {
  return (
    <Select name={name} defaultValue={defaultValue} required={required}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className={popupClassName}>
        {projectDefaultValue && (
          <SelectItem value={projectDefaultValue}>
            プロジェクトの既定値
          </SelectItem>
        )}
        {ticketTypeChoices.map((type) => (
          <SelectItem key={type} value={type}>
            <TicketTypeBadge type={type} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
