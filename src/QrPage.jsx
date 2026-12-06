import React, { useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';

const configured = import.meta.env.VITE_QUEST_PUBLIC_URL?.trim() ?? '';
const overrideKey = 'jetbrains.quest.qr.' + configured;

function destination(value) {
  const address = value.trim();
  if (!address) return null;
  try {
    const bareIp = /^\d+(?:\.\d+){3}$/.test(address);
    const url = new URL(bareIp ? 'http://' + address + ':5174' :
      address.includes('://') ? address : 'http://' + address);
    const host = url.hostname.replace(/\.$/, '');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        /^(localhost|.*\.localhost|127\.|0\.|169\.254\.|\[::(?:1)?\]|\[fe[89ab][\da-f]:)/i.test(host) ||
        !/[.:]/.test(host) || !['/', '/quest', '/quest/'].includes(url.pathname)) return null;
    url.pathname = '/quest';
    url.search = url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

function loadOverride() {
  try {
    return sessionStorage.getItem(overrideKey) ?? '';
  } catch {
    return '';
  }
}

export function QrPage() {
  const [draft, setDraft] = useState(loadOverride);
  const [copyStatus, setCopyStatus] = useState('');
  const field = useRef(null);
  const fallback = destination(configured) ?? destination(location.origin);
  const url = draft.trim() ? destination(draft) : fallback;

  function changeOverride(value) {
    setDraft(value);
    setCopyStatus('');
    try {
      if (destination(value)) sessionStorage.setItem(overrideKey, value);
      else sessionStorage.removeItem(overrideKey);
    } catch {
      // The field still works when tab storage is unavailable.
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus('Link copied.');
    } catch {
      field.current.focus();
      field.current.select();
      let copied = false;
      try { copied = document.execCommand('copy'); } catch { /* Use native selection. */ }
      setCopyStatus(copied ? 'Link copied.' : 'Link selected. Use your browser’s copy command.');
    }
  }

  return <section className="quest-panel quest-qr">
    <div className="qr-story">
      <div className="qr-brand"><span className="brand-jb" aria-hidden="true">JB</span>JetBrains Quest</div>
      <h1>Continue Your Adventure</h1>
      <p>Scan to explore the JetBrains islands.</p>
      <img src="/art/ostrvo.svg" alt="" />
    </div>
    <div className="qr-controls">
      {url ? <div className="qr-frame-box"><QRCodeSVG value={url} size={384} level="M" marginSize={4} title="JetBrains Quest map QR code" /></div> :
        <div className="qr-placeholder"><p role="alert">{draft.trim() ? 'Enter a valid LAN IP or public quest URL.' :
          'Phones cannot reach this local address. Enter the booth computer’s LAN IP or a public quest URL.'}</p></div>}
      <label htmlFor="quest-url">Destination URL</label>
      <input ref={field} id="quest-url" value={url ?? ''} placeholder="Waiting for a reachable address" readOnly />
      <div className="qr-configuration">
        <label htmlFor="quest-override">Booth LAN IP or public quest URL</label>
        <input id="quest-override" value={draft} onChange={(event) => changeOverride(event.target.value)}
          placeholder="e.g. 192.168.1.20" autoComplete="off" spellCheck={false} inputMode="url"
          aria-invalid={Boolean(draft.trim() && !url)} />
        {configured && !destination(configured) && <p role="status">VITE_QUEST_PUBLIC_URL is invalid or local-only.</p>}
      </div>
      <div className="quest-actions qr-actions"><button className="quest-button" disabled={!url} onClick={copyLink}>Copy Link</button>
        <button className="quest-button quest-secondary" disabled={!url} onClick={() => print()}>Print QR</button></div>
      {copyStatus && <p className="qr-copy-status" role="status">{copyStatus}</p>}
    </div>
  </section>;
}
