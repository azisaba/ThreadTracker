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
  children,
}: {
  title: string;
  triggerStyle?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button style={triggerStyle}>{title}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-auto bg-white text-slate-900">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="sr-only">
          必要な項目を入力して保存します。
        </DialogDescription>
        {children}
        <DialogClose className="justify-self-start text-sm text-slate-600">
          キャンセル
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
