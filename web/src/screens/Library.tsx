import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useStore } from '../lib/store';
import { back, go } from '../lib/router';
import { kindOf } from '../lib/data';
import { Page, PageTitle, Button, Ic, Empty, ProductArt } from '../ui/index';

// what I bought: each opens on its product page, where it reads, plays or downloads
export default function Library() {
  const { S, a } = useStore();
  const [items, setItems] = useState<{ product_id: string; name: string; kind: string | null; bought_at: number }[] | null>(null);
  useEffect(() => { if (S.auth === 'in') api<{ items: typeof items }>('/shop/library').then(r => setItems(r.items || [])).catch(() => setItems([])); }, [S.auth]);
  if (S.auth === 'out') return <Page crumb="Back" onBack={() => back('me')}><Empty icon={<Ic.Box />} title="Your library" text="Sign in with the email you bought with." action={<Button onClick={() => a.openSignin()}>Sign in</Button>} /></Page>;
  return (
    <Page crumb="Profile" onBack={() => back('me')}>
      <PageTitle h="Your library" p="Everything you bought, ready to read, play or download." />
      {!items ? <div className="grid h-40 place-items-center"><span className="h-8 w-8 animate-spin rounded-full border-2 border-cream-200 border-t-army" /></div>
        : !items.length ? <Empty icon={<Ic.Box />} title="Nothing yet" text="What you buy shows up here." action={<Button tone="secondary" onClick={() => go('feed')}>Browse</Button>} />
        : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{items.map(x => (
          <button key={x.product_id} onClick={() => go('p/' + x.product_id)} className="flex flex-col gap-2 text-left">
            <ProductArt p={{ name: x.name, kind: x.kind || undefined, id: x.product_id }} className="block aspect-square w-full overflow-hidden rounded-2xl border border-cream-200 bg-cream-100" />
            <span className="[overflow-wrap:anywhere] text-[14px] font-semibold">{x.name}</span><span className="text-caption text-ink-soft">{kindOf(x.kind)[1]}</span>
          </button>))}</div>}
    </Page>
  );
}
