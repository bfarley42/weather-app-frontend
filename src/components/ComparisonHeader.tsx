import { useState } from 'react';
import { ArrowLeft, Moon, Share2, Sun } from 'lucide-react';

export default function ComparisonHeader({ title, url, dark, setDark, onBack }: {
  title: string; url: string; dark: boolean; setDark: (dark: boolean) => void; onBack: () => void;
}) {
  const [share, setShare] = useState('');
  async function shareLink() {
    try {
      if (navigator.share) await navigator.share({ title, url });
      else { await navigator.clipboard.writeText(url); setShare('Link copied'); }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setShare(url);
    }
  }

  return <>
      <header>
        <button aria-label="Back to weather" onClick={onBack}><ArrowLeft size={19}/></button>
        <h1>{title}</h1>
        <button aria-label={dark ? 'Light mode' : 'Dark mode'} onClick={() => setDark(!dark)}>
          {dark ? <Sun size={18}/> : <Moon size={18}/>}
        </button>
        <button disabled={!url} onClick={shareLink}><Share2 size={16} />Share</button>
      </header>
      {share && <div role="status">{share.startsWith('http') ?
        <input aria-label="Comparison link" readOnly value={share} onFocus={e => e.target.select()} /> : share}</div>}
  </>;
}
