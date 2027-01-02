export default function LoadingContracts() {
  return (
    <div className="desk-directory" role="status" aria-label="Loading contracts">
      <div className="mx-auto max-w-5xl">
        <h1 className="desk-title">Contracts</h1>
        <div className="grid gap-3 motion-safe:animate-pulse" aria-hidden="true">
          <div className="contract-panel h-[70px]" />
          <div className="h-11 rounded-lg bg-white" />
          <div className="contract-panel h-28" />
        </div>
      </div>
    </div>
  );
}
