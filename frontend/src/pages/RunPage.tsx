export default function RunPage({ runId, onBack }: { runId: string; onBack: () => void }) {
  return <div><button onClick={onBack}>← Dossiers</button> <span className="font-mono">{runId}</span></div>
}
