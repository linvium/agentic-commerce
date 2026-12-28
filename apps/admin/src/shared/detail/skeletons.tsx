import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { PageHeader, Skeleton, SkeletonRegion, SurfaceCanvas } from '../ui';
import type { SectionHue } from './hues';
import { DetailPageBody } from './page-body';
import { IconTile } from './section-card';
import {
  FormRowsShape,
  KeyValueRowsShape,
  MediaRowsShape,
  ProgressShape,
  TextShape,
  TimelineRowsShape,
} from './skeleton-shapes';

type Rows = 'key-value' | 'media' | 'timeline' | 'form';

export type SectionSkeletonProps = {
  /** Known before the data: the real tile and title, so only the body changes. */
  hue?: SectionHue;
  icon?: LucideIcon;
  title?: string;
  rows?: number;
  shape?: Rows;
};

const SHAPES: Record<Rows, (props: { rows: number }) => ReactNode> = {
  'key-value': KeyValueRowsShape,
  media: MediaRowsShape,
  timeline: TimelineRowsShape,
  form: FormRowsShape,
};

function CardShape({ hue, icon, title, rows = 3, shape = 'key-value' }: SectionSkeletonProps) {
  const Body = SHAPES[shape];
  return (
    <div className="surface-card overflow-hidden text-sm">
      <div
        className={`bg-panel flex items-center gap-2.5 px-4 py-2.5 ${rows > 0 ? 'border-border border-b' : ''}`}
      >
        {icon && hue ? (
          <IconTile icon={icon} hue={hue} />
        ) : (
          <Skeleton className="size-7 rounded-md" />
        )}
        {title ? <span className="font-semibold">{title}</span> : <TextShape className="w-28" />}
      </div>
      {rows > 0 ? <Body rows={rows} /> : null}
    </div>
  );
}

/** A whole section card that is pending; inside a `SectionCard` use its `loading` prop instead. */
export function SectionCardSkeleton(props: SectionSkeletonProps) {
  return (
    <SkeletonRegion>
      <CardShape {...props} />
    </SkeletonRegion>
  );
}

/** Label and value rows that are pending, outside a card (a `KeyValueList`). */
export function KeyValueSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <SkeletonRegion>
      <KeyValueRowsShape rows={rows} />
    </SkeletonRegion>
  );
}

export type DetailPageSkeletonProps = {
  /** The page header, when something of the record is already known; otherwise placeholders. */
  header?: ReactNode;
  /** Steps of the progress strip; 0 when the page has none. */
  progress?: number;
  /** Across both columns, after the progress strip (stat tiles). */
  top?: ReactNode;
  main?: readonly SectionSkeletonProps[];
  rail?: readonly SectionSkeletonProps[];
};

const MAIN: readonly SectionSkeletonProps[] = [{ shape: 'media' }, { shape: 'timeline' }];
const RAIL: readonly SectionSkeletonProps[] = [{ rows: 5 }, { rows: 3 }, { rows: 2 }];

const cards = (list: readonly SectionSkeletonProps[]) =>
  list.map((card, index) => <CardShape key={card.title ?? index} {...card} />);

/** A detail page whose record is pending: header, progress strip and two columns of cards. */
export function DetailPageSkeleton({
  header,
  progress = 0,
  top,
  main = MAIN,
  rail = RAIL,
}: DetailPageSkeletonProps) {
  return (
    <SurfaceCanvas>
      {header ?? (
        <PageHeader title="">
          <Skeleton className="h-4 w-40" />
        </PageHeader>
      )}
      <SkeletonRegion>
        <DetailPageBody
          top={
            <>
              {progress > 0 ? <ProgressShape steps={progress} /> : null}
              {top}
            </>
          }
          main={cards(main)}
          rail={cards(rail)}
        />
      </SkeletonRegion>
    </SurfaceCanvas>
  );
}

/** The body of a side sheet whose record is pending. */
export function SheetSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <SkeletonRegion className="flex flex-col gap-3 text-sm">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="grid grid-cols-[10rem_1fr] gap-x-4">
          <TextShape className="w-24" />
          <TextShape className={index % 2 === 0 ? 'w-48 max-w-full' : 'w-32'} />
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** A settings or form section that is pending: the title column and the card of fields. */
export function FormSectionSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <SkeletonRegion className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <div className="flex flex-col gap-1">
        <TextShape className="w-32" />
        <TextShape className="w-48 max-w-full" />
      </div>
      <div className="surface-card">
        <FormRowsShape rows={rows} />
      </div>
    </SkeletonRegion>
  );
}

/** A row of stat tiles that is pending. */
export function StatTilesSkeleton({ tiles = 4 }: { tiles?: number }) {
  return (
    <SkeletonRegion className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {Array.from({ length: tiles }, (_, index) => (
        <div key={index} className="surface-card flex flex-col gap-2 p-4">
          <TextShape className="w-20" />
          <Skeleton className="h-6 w-28" />
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** A page of which nothing is known yet: the router's default pending state. */
export function PageSkeleton() {
  return (
    <SurfaceCanvas>
      <PageHeader title="">
        <Skeleton className="h-4 w-40" />
      </PageHeader>
      <SkeletonRegion className="flex flex-col gap-4 p-4 md:p-6">
        <CardShape rows={4} />
        <CardShape rows={3} />
      </SkeletonRegion>
    </SurfaceCanvas>
  );
}
