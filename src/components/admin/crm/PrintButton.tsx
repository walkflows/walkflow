"use client";

import { adminBtn } from "@/components/admin/styles";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className={adminBtn.primary}>
      Print or save as PDF
    </button>
  );
}
