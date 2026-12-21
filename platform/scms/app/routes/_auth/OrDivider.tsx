export function OrDivider() {
  return (
    <div className="flex gap-2 items-center w-full">
      <div className="w-full h-[1px] bg-muted-foreground/40" />
      <div className="px-2 font-light bg-inherit text-muted-foreground">or</div>
      <div className="w-full h-[1px] bg-muted-foreground/40" />
    </div>
  );
}
