import Link from "next/link";
import styles from "./membership-search.module.css";

export function MembershipSearch({ pathname, query, customerUid }: { pathname: string; query: string; customerUid?: string | null }) {
  const reset = customerUid ? `${pathname}?customer=${encodeURIComponent(customerUid)}` : pathname;
  return <form method="get" action={pathname} className={styles.search} role="search" aria-label="Search studio memberships">
    {customerUid && <input type="hidden" name="customer" value={customerUid} />}
    <label htmlFor="membership-search">Search customer, email or plan</label>
    <div><input id="membership-search" type="search" name="q" maxLength={120} defaultValue={query} placeholder="Name, email or plan" /><button type="submit">Search</button>{query && <Link prefetch={false} href={reset}>Clear search</Link>}</div>
    <p>Results load in pages. Search checks up to 100 customers at a time; use Next page to continue, including when a section has no matches.</p>
  </form>;
}
