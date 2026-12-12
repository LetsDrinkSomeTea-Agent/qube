export function CurseforgeNotice({ message }: { message: string }) {
  return (
    <div
      role="status"
      className="rounded-md border border-yellow-500/50 bg-yellow-500/10 p-4 text-sm text-yellow-700 dark:text-yellow-400"
    >
      {message}
    </div>
  );
}
