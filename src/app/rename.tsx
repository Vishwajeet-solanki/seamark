import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { SheetForm } from '@/components/sheet-form';
import { entryKind, renameEntry } from '@/lib/library-fs';
import { basename, extensionOf, safeFileName } from '@/shared/paths';
import { useLibrary } from '@/stores/library';
import { toast } from '@/stores/toast';

/** Renames a document or folder in the library, carrying its index, position and favourite along. */
export default function RenameSheet() {
  const { path = '' } = useLocalSearchParams<{ path: string }>();
  const router = useRouter();
  const [isFile] = useState(() => entryKind(path) === 'file');
  const current = basename(path);
  const ext = isFile ? extensionOf(current) : '';
  const [name, setName] = useState(ext ? current.slice(0, -(ext.length + 1)) : current);
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const clean = safeFileName(name);
    const next = ext ? `${clean}.${ext}` : clean;
    if (next === current) {
      router.back();
      return;
    }
    try {
      const target = renameEntry(path, next);
      useLibrary.getState().recordRename(path, target);
      toast('Renamed');
      router.back();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <SheetForm
      title={isFile ? 'Rename document' : 'Rename folder'}
      description={isFile ? `The file name. The document’s title comes from its contents.` : undefined}
      value={name}
      onChangeText={(t) => {
        setName(t);
        setError(null);
      }}
      onSubmit={submit}
      submitLabel="Rename"
      status={error}
      inputProps={{ selectTextOnFocus: true, autoCapitalize: 'sentences' }}
    />
  );
}
