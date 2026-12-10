import { Card } from '../../components/ui'
import { DocNotes } from '../../components/viewer'
import type { Note, RunDetail } from '../../types'
import { Problems } from './AnalysisTab'
import ReviewPanel from './ReviewPanel'

export default function SummaryTab({ run, onDone, onNote }: { run: RunDetail; onDone: () => void; onNote: (n: Note) => void }) {
  const notes = run.notes ?? []
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[1fr_380px]">
      <Problems run={run} />
      <div className="space-y-6">
        {(run.needs_human_review || (run.reviews?.length ?? 0) > 0) && <ReviewPanel run={run} onDone={onDone} />}
        <Card>
          <DocNotes run={run} doc={null} notes={notes} onNote={onNote} placeholder="Appel à l'assuré, pièce reçue, avis de l'expert…" />
        </Card>
      </div>
    </div>
  )
}
