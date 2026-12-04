"use client";

import { Button } from "./ui/button";
import type { CSSProperties, ReactNode } from "react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "./ui/dialog";

export function FormDialog({
  title,
  triggerStyle,
  triggerIcon,
  triggerLabel,
  open,
  onOpenChange,
  children,
}: {
  title: string;
  triggerStyle?: CSSProperties;
  triggerIcon?: ReactNode;
  triggerLabel?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button
          type="button"
          style={triggerStyle}
          size={triggerIcon ? "icon-sm" : "default"}
          variant={triggerIcon ? "outline" : "default"}
          aria-label={triggerIcon ? title : undefined}
        >
          {triggerIcon ?? triggerLabel ?? title}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-auto bg-background text-foreground">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="sr-only">
          必要な項目を入力して保存します。
        </DialogDescription>
        {children}
        <DialogClose className="justify-self-start text-sm text-muted-foreground">
          キャンセル
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
