"use client";

import { useSyncExternalStore } from "react";

function partOfDay(): string {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}
const subscribe = () => () => {};

/** "Good evening, Joshua" using the visitor's own clock (the server's clock may be in another time zone). */
export function Greeting({ name }: { name: string }) {
  const part = useSyncExternalStore(subscribe, partOfDay, () => "Hello");
  return (
    <>
      {part}, {name}
    </>
  );
}
