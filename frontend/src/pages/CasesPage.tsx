import { ArrowRight, ChevronDown, FileImage, FileText, Loader2, Mic, Play, ScanLine, Upload } from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { api } from '../api'
import { Badge, Button, Card, ErrorBox, routeTone } from '../components/ui'
import { ROUTE_SHORT } from '../lib/labels'
import { navigate } from '../lib/router'
import type { CaseInfo, RunSummary } from '../types'

// Display titles in French (the source data is partly in English).
export const TITLES: Record<string, string> = {
  'CLM-KIT-001': 'Dossier complet et cohérent',
  'CLM-KIT-002': 'Dossier falsifié',
  'CLM-SYN-001': 'Choc latéral en stationnement',
  'CLM-SYN-002': 'Choc avant à basse vitesse, devis absent',
  'CLM-SYN-003': 'Dégâts importants après un incident de nuit',
  'CLM-SYN-004': 'Panne moteur sans collision',
  'TST-001': 'Collision arrière simple, devis PDF', 'TST-002': 'Bris de glace : aucune clause ne le couvre',
  'TST-003': 'Photo des dommages absente', 'TST-004': 'Montant déclaré 3,6 fois le devis',
  'TST-005': 'Panne mécanique, type à déduire', 'TST-006': 'Sinistre avant le début du contrat',
  'TST-007': 'Photo JPEG corrompue', 'TST-008': 'Photo réelle, non évaluable sans modèle de vision',
  'TST-009': 'Devis en français, date jj/mm/aaaa, sous-total', 'TST-010': 'Vol : aucune clause ne le couvre',
  'TST-011': "Devis daté 5 jours avant l'accident", 'TST-012': 'Avant déclaré, photo et devis montrent l’arrière',
  'TST-013': 'Pièce jointe .docx non prise en charge', 'TST-014': 'Date du sinistre absente',
  'TST-015': 'Collision avant simple',
}
const KIT_DETAIL: Record<string, { pitch: string; traps?: string[] }> = {
  'CLM-KIT-001': {
    pitch: 'Dates, zone, immatriculation, montants et déclaration orale concordent. Les photos sont réelles : sans modèle de vision, elles sont transmises à un gestionnaire.',
  },
  'CLM-KIT-002': {
    pitch: 'Mêmes pièces en apparence, mais six pièges :',
    traps: ['devis daté avant l’accident', 'autre immatriculation', 'réparation à l’arrière, choc à l’avant',
      'total du devis faux', 'franchise non déduite', 'version orale contradictoire'],
  },
}

export default function CasesPage() {
  const [cases, setCases] = useState<CaseInfo[]>([])
  const [runs, setRuns] = useState<RunSummary[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showTest, setShowTest] = useState(false)

  useEffect(() => {
    api.cases().then(setCases).catch((e) => setError(e.message))
    api.runs().then(setRuns).catch(() => {})
  }, [])

  const run = async (caseId: string) => {
    setBusy(caseId); setError(null)
    try { navigate({ name: 'run', runId: (await api.runCase(caseId)).run_id }) } catch (e: any) { setError(e.message); setBusy(null) }
  }
  const upload = async (files: File[]) => {
    if (!files.length) return
    setBusy('upload'); setError(null)
    try { navigate({ name: 'run', runId: (await api.upload(files)).run_id }) } catch (e: any) { setError(e.message); setBusy(null) }
  }
  const group = (s: CaseInfo['split']) => cases.filter((c) => c.split === s)

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dossiers de sinistre</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            VeriClaim lit chaque pièce, croise les informations, calcule un risque de fraude explicable et propose une
            décision dont chaque phrase cite ses preuves. Les cas douteux vont toujours à un gestionnaire.
          </p>
        </div>
        <Steps />
      </header>
      {error && <ErrorBox message={error} />}

      <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <div className="space-y-8">
          <section>
            <SectionTitle title="Démonstration" hint="dossiers réalistes : photos réelles, devis PDF, déclaration orale, constat" />
            <div className="grid gap-4 md:grid-cols-2">
              {group('kit').map((c) => <KitCard key={c.case_id} c={c} busy={busy} onRun={run} />)}
            </div>
          </section>

          <section>
            <SectionTitle title="Cas obligatoires du sujet" hint="les 4 dossiers synthétiques de référence" />
            <div className="grid gap-3 sm:grid-cols-2">
              {group('dev').map((c) => <CaseRow key={c.case_id} c={c} busy={busy} onRun={run} />)}
            </div>
          </section>

          <section>
            <button onClick={() => setShowTest(!showTest)} className="flex w-full items-center justify-between text-left">
              <SectionTitle title={`Jeu de test séparé (${group('test').length} dossiers)`}
                hint="jamais utilisé pour régler les règles ; sert à mesurer" />
              <ChevronDown size={18} className={`mb-3 text-muted transition ${showTest ? 'rotate-180' : ''}`} />
            </button>
            {showTest && (
              <div className="grid gap-3 sm:grid-cols-2">
                {group('test').map((c) => <CaseRow key={c.case_id} c={c} busy={busy} onRun={run} />)}
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <Dropzone busy={busy === 'upload'} disabled={busy !== null} onFiles={upload} />
          <Card title="Traitements récents">
            {runs.length === 0 ? <p className="text-sm text-muted">Aucun traitement pour l'instant.</p> : (
              <ul className="-my-1 divide-y divide-line">
                {runs.slice(0, 8).map((r) => (
                  <li key={r.run_id}>
                    <a href={`#/dossier/${r.run_id}`} className="flex items-center justify-between gap-2 py-2 hover:opacity-80">
                      <span className="min-w-0">
                        <span className="block font-mono text-xs">{r.claim_id}</span>
                        <span className="block truncate text-[11px] text-muted">{r.source.replace('case:', '')}</span>
                      </span>
                      <Badge t={routeTone(r.route)}>{ROUTE_SHORT[r.route]}</Badge>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </aside>
      </div>
    </div>
  )
}

function Steps() {
  const steps = ['Pièces lues', 'Informations croisées', 'Décision citée', 'Humain si doute']
  return (
    <ol className="hidden items-center gap-2 text-xs text-muted xl:flex">
      {steps.map((s, i) => (
        <li key={s} className="flex items-center gap-2">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand">{i + 1}</span>
          {s}{i < steps.length - 1 && <ArrowRight size={12} className="text-slate-300" />}
        </li>
      ))}
    </ol>
  )
}

function SectionTitle({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
      <h2 className="text-base font-semibold">{title}</h2>
      <span className="text-xs text-muted">{hint}</span>
    </div>
  )
}

function KitCard({ c, busy, onRun }: { c: CaseInfo; busy: string | null; onRun: (id: string) => void }) {
  const d = KIT_DETAIL[c.case_id]
  const fake = c.expected_route === 'fraud_review'
  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-line bg-white shadow-sm">
      <div className={`h-1 ${fake ? 'bg-rose-400' : 'bg-emerald-400'}`} />
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-mono text-xs text-muted">{c.case_id}</div>
            <h3 className="mt-0.5 text-lg font-semibold">{TITLES[c.case_id] ?? c.title}</h3>
          </div>
          {c.expected_route && <Badge t={routeTone(c.expected_route)}>attendu : {ROUTE_SHORT[c.expected_route]}</Badge>}
        </div>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">{d?.pitch}</p>
        {d?.traps && (
          <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
            {d.traps.map((t) => <li key={t} className="flex gap-1.5"><span className="text-rose-500">•</span>{t}</li>)}
          </ul>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-4 text-muted">
          <span className="flex items-center gap-1 text-xs"><FileImage size={14} /> 2 photos</span>
          <span className="flex items-center gap-1 text-xs"><FileText size={14} /> devis PDF</span>
          <span className="flex items-center gap-1 text-xs"><Mic size={14} /> déclaration orale</span>
          <span className="flex items-center gap-1 text-xs"><ScanLine size={14} /> constat, carte grise</span>
        </div>
        <Button onClick={() => onRun(c.case_id)} disabled={busy !== null} className="mt-4 self-start">
          {busy === c.case_id ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />} Analyser ce dossier
        </Button>
      </div>
    </div>
  )
}

function CaseRow({ c, busy, onRun }: { c: CaseInfo; busy: string | null; onRun: (id: string) => void }) {
  return (
    <button onClick={() => onRun(c.case_id)} disabled={busy !== null}
      className="group flex items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-3 text-left shadow-sm transition hover:border-blue-300 hover:shadow disabled:opacity-60">
      <span className="min-w-0">
        <span className="block font-mono text-[11px] text-muted">{c.case_id}</span>
        <span className="block truncate text-sm font-medium">{TITLES[c.case_id] ?? c.title}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {c.expected_route && <Badge t={routeTone(c.expected_route)}>{ROUTE_SHORT[c.expected_route]}</Badge>}
        {busy === c.case_id ? <Loader2 size={16} className="animate-spin text-brand" />
          : <Play size={15} className="text-slate-300 transition group-hover:text-brand" />}
      </span>
    </button>
  )
}

function Dropzone({ busy, disabled, onFiles }: { busy: boolean; disabled: boolean; onFiles: (f: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); if (!disabled) onFiles(Array.from(e.dataTransfer.files)) }
  return (
    <Card title="Déposer un dossier" subtitle="claim.json + photos + devis (10 fichiers max)">
      <input ref={input} type="file" multiple className="hidden"
        onChange={(e) => { onFiles(Array.from(e.target.files ?? [])); e.target.value = '' }} />
      <div onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={drop}
        onClick={() => !disabled && input.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${
          over ? 'border-brand bg-brand-soft' : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'}`}>
        {busy ? <Loader2 size={22} className="animate-spin text-brand" /> : <Upload size={22} className="text-slate-400" />}
        <span className="text-sm font-medium">{busy ? 'Analyse en cours…' : 'Glisser les fichiers ici'}</span>
        <span className="text-xs text-muted">ou cliquer pour choisir</span>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-muted">
        Un fichier manquant, vide ou illisible est signalé dans le résultat, jamais ignoré.
      </p>
    </Card>
  )
}
