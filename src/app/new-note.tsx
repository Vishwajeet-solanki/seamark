import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { SheetForm } from '@/components/sheet-form';
import { createNote } from '@/lib/editing';
import { folderTitle } from '@/lib/library';
import { UNCLASSIFIED } from '@/shared/library-rules';
import { useLibrary } from '@/stores/library';
import { toast } from '@/stores/toast';

/** Starts a new Markdown note in a folder (or Unclassified), then opens it in the editor. */
export default function NewNoteSheet() {
  const { into = '' } = useLocalSearchParams<{ into?: string }>();
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    try {
      const { path, linkedError } = await createNote(into, title.trim());
      useLibrary.getState().touch();
      if (linkedError) toast(`Created in Seamark, but not in your phone folder: ${linkedError}`, 'error');
      router.dismiss();
      router.push({ pathname: '/edit', params: { path, fresh: '1' } });
    } catch (err) {
      setError(`Couldn’t create the note: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SheetForm
      title="New note"
      description={into ? `In “${folderTitle(into)}”.` : `In ${UNCLASSIFIED}. Move it to a folder whenever you like.`}
      value={title}
      onChangeText={(t) => {
        setTitle(t);
        setError(null);
      }}
      onSubmit={() => void submit()}
      submitLabel="Create and edit"
      busy={busy}
      status={error}
      inputProps={{ placeholder: 'Title', autoCapitalize: 'sentences' }}
    />
  );
}
