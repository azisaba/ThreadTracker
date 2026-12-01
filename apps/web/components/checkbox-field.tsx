"use client";

import { useId, type ComponentProps, type ReactNode } from "react";
import { Checkbox } from "./ui/checkbox";
import { Field, FieldLabel } from "./ui/field";

export function CheckboxField({
  children,
  ...props
}: ComponentProps<typeof Checkbox> & { children: ReactNode }) {
  const id = useId();
  return (
    <Field orientation="horizontal" className="min-h-6 w-fit shrink-0">
      <Checkbox {...props} id={id} />
      <FieldLabel
        htmlFor={id}
        className="cursor-pointer leading-normal whitespace-nowrap"
      >
        {children}
      </FieldLabel>
    </Field>
  );
}
