import type { ReactNode } from 'react';

type DetailPageBodyProps = {
  /** Across both columns: banners and the progress strip. */
  top?: ReactNode;
  main: ReactNode;
  /** The right rail; stacks under the main column below `lg`. */
  rail: ReactNode;
};

/** The body of a detail page under its header; the page and its skeleton share it. */
export function DetailPageBody({ top, main, rail }: DetailPageBodyProps) {
  return (
    <div className="flex flex-col gap-4 p-4 md:p-6">
      {top}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-4">{main}</div>
        <div className="flex min-w-0 flex-col gap-4">{rail}</div>
      </div>
    </div>
  );
}
