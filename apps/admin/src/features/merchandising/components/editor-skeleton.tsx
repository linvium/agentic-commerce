import { FormSectionSkeleton } from '../../../shared/detail';
import { PageHeader } from '../../../shared/ui';

/** A new placement or rule while what it starts from is pending. */
export function EditorSkeleton({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <div className="flex flex-col gap-6 p-6">
        <FormSectionSkeleton rows={4} />
        <FormSectionSkeleton rows={3} />
      </div>
    </>
  );
}
