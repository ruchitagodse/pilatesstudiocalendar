"use client";
export default function ErrorPage({ reset }: { reset: () => void }) { return <main style={{ padding: 28 }}><h1>Festival Creative is unavailable</h1><p>Check your connection or ask your platform administrator to verify the studio configuration.</p><button onClick={reset}>Try again</button></main>; }
