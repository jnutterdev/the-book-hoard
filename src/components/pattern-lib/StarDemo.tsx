"use client";

import { useState } from "react";
import { StarInput } from "@/components/ui/StarInput";

export function StarDemo() {
    const [value, setValue] = useState<number | null>(3.5);
    return <StarInput value={value} onChange={setValue} />;
}
