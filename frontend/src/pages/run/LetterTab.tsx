import { Check, Copy, Printer } from 'lucide-react'
import { useState } from 'react'
import { Button, Card } from '../../components/ui'
import type { RunDetail } from '../../types'

export default function LetterTab({ run }: { run: RunDetail }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => { await navigator.clipboard.writeText(run.result.letter); setCopied(true); setTimeout(() => setCopied(false), 1500) }
  return (
    <Card title="Lettre à l'assuré" subtitle={run.needs_human_review ? 'brouillon : à valider par le gestionnaire avant envoi' : 'générée depuis la décision, sans texte libre inventé'}
      aside={<div className="no-print flex gap-2">
        <Button variant="secondary" onClick={copy}>{copied ? <Check size={15} /> : <Copy size={15} />} Copier</Button>
        <Button variant="secondary" onClick={() => window.print()}><Printer size={15} /> Imprimer</Button>
      </div>}>
      <article className="mx-auto max-w-2xl whitespace-pre-wrap rounded-lg border border-line bg-white px-10 py-8 font-serif text-[15px] leading-7 shadow-inner">
        {run.result.letter}
      </article>
    </Card>
  )
}
