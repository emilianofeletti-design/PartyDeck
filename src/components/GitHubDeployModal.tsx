import React, { useState } from 'react';
import { Check, Copy, X, Terminal, Globe, ShieldCheck } from 'lucide-react';

interface GitHubDeployModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const GITHUB_WORKFLOW_YAML = `name: Deploy PWA to GitHub Pages

on:
  push:
    branches: ["main"]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: "pages"
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js 22
        uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Install dependencies
        run: npm install --legacy-peer-deps

      - name: Build PWA static bundle with isolated repo scope
        env:
          GITHUB_PAGES_BASE: /\${{ github.event.repository.name }}/
        run: npm run build

      - name: Setup Pages
        uses: actions/configure-pages@v5

      - name: Upload artifact
        uses: actions/upload-pages-artifact@v3
        with:
          path: './dist'

  deploy:
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    needs: build
    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4`;

export const GitHubDeployModal: React.FC<GitHubDeployModalProps> = ({ isOpen, onClose }) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(GITHUB_WORKFLOW_YAML);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-xl bg-[#18221c] border border-stone-700/80 p-6 shadow-2xl text-stone-100 my-8">
        <div className="flex items-center justify-between pb-4 border-b border-stone-800">
          <div>
            <h2 className="text-xl font-display font-semibold text-amber-300">
              Distribuzione Gratuita su GitHub Pages (Multi-PWA Safe)
            </h2>
            <p className="text-xs text-stone-400 mt-1">
              Manifesto isolato per sottocartella: non entra mai in conflitto con altre tue PWA sullo stesso account GitHub.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-stone-400 hover:text-stone-100 hover:bg-stone-800 transition-colors cursor-pointer"
            aria-label="Chiudi finestra"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4 text-sm">
          <div className="flex items-start gap-3 p-3.5 rounded-lg bg-emerald-950/35 border border-emerald-700/40 text-xs text-emerald-100">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <strong>Isolamento Manifest Multi-PWA su GitHub Pages:</strong> Il file <code className="text-amber-200">vite.config.ts</code> e la GitHub Action impostano automaticamente <code className="text-amber-200">id</code>, <code className="text-amber-200">scope</code> e <code className="text-amber-200">start_url</code> sul percorso esatto del repository (<code className="text-amber-200">/{'<nome-repo>'}/?app=tavolo-sociale-pwa</code>), così l&apos;installazione apre sempre <strong>Tavolo Sociale</strong> senza sovrascrivere altre PWA del tuo dominio <code className="text-amber-200">github.io</code>.
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-lg bg-[#121a16] border border-stone-800">
              <div className="text-xs font-mono-num text-amber-400">01. Repository</div>
              <p className="mt-1 text-xs text-stone-300 leading-relaxed">
                Carica il progetto su un repository pubblico GitHub. Il nome del repo viene rilevato automaticamente dal workflow.
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-[#121a16] border border-stone-800">
              <div className="text-xs font-mono-num text-amber-400">02. Domini Firebase</div>
              <p className="mt-1 text-xs text-stone-300 leading-relaxed">
                In Firebase Console &rarr; Authentication &rarr; Settings &rarr; Authorized domains, aggiungi <code className="text-amber-200">tuo-utente.github.io</code>.
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-[#121a16] border border-stone-800">
              <div className="text-xs font-mono-num text-amber-400">03. Attiva Pages</div>
              <p className="mt-1 text-xs text-stone-300 leading-relaxed">
                In <strong>Settings &rarr; Pages</strong> imposta Source su <strong>GitHub Actions</strong>: la PWA va online in HTTPS gratis.
              </p>
            </div>
          </div>

          <div className="rounded-lg bg-[#0e1411] border border-stone-800 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 bg-stone-900/90 border-b border-stone-800">
              <div className="flex items-center gap-2 text-xs font-mono-num text-stone-300">
                <Terminal className="w-3.5 h-3.5 text-amber-400" />
                <span>.github/workflows/deploy.yml</span>
              </div>
              <button
                onClick={handleCopy}
                className="flex items-center gap-1.5 px-3 py-1 rounded-md bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-200 transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copiato negli appunti' : 'Copia YAML'}</span>
              </button>
            </div>
            <pre className="p-4 text-xs font-mono-num text-stone-300 overflow-x-auto max-h-52 leading-relaxed">
              {GITHUB_WORKFLOW_YAML}
            </pre>
          </div>

          <div className="flex items-start gap-3 p-3.5 rounded-lg bg-stone-900/60 border border-stone-800 text-xs text-stone-300">
            <Globe className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong>Multiplayer Online ovunque:</strong> Grazie a Firebase Firestore integrato nel bundle statico, gli amici possono collegarsi ognuno dal proprio smartphone anche da paesi lontani inserendo il codice della stanza.
            </div>
          </div>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-lg bg-amber-600 text-xs font-semibold text-stone-950 hover:bg-amber-500 transition-colors cursor-pointer"
          >
            Chiudi Guida
          </button>
        </div>
      </div>
    </div>
  );
};
