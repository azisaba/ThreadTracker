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
}: {
  id: string;
  name: string;
  defaultValue: string;
  required?: boolean;
  popupClassName?: string;
}) {
  return (
    <Select name={name} defaultValue={defaultValue} required={required}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className={popupClassName}>
        {ticketTypeChoices.map((type) => (
          <SelectItem key={type} value={type}>
            <TicketTypeBadge type={type} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
