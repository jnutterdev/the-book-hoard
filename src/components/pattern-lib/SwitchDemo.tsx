"use client";

import { useState } from "react";
import { Switch } from "@/components/book/EntryControls";

/** The real switch, with state of its own so it can be tried out. */
export function SwitchDemo() {
    const [owned, setOwned] = useState(true);
    return <Switch checked={owned} onChange={setOwned} label="I own a copy" />;
}
