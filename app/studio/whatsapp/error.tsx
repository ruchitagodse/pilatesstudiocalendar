"use client";
export default function Error({ reset }: { reset: () => void }) { return <div role="alert"><p>WhatsApp could not be loaded.</p><button onClick={reset}>Try again</button></div>; }
