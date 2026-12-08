import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { SheetForm } from '@/components/sheet-form';
import { folderTitle } from '@/lib/library';
import { createFolder } from '@/lib/library-fs';
import { basename } from '@/shared/paths';
import { useLibrary } from '@/stores/library';
import { toast } from '@/stores/toast';

/** Creates a folder inside another (or at the top level), at any depth. */
export default function NewFolderSheet() {
  const { parent = '' } = useLocalSearchParams<{ parent?: string }>();
  const router = useRouter();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    try {
      const path = createFolder(parent, name.trim());
      useLibrary.getState().touch();
      toast(`Created “${basename(path)}”`, 'success');
      router.back();
    } catch (err) {
      setError(`Couldn’t create the folder: ${(err as Error).message}`);
    }
  };

  return (
    <SheetForm
      title="New folder"
      description={parent ? `Inside “${folderTitle(parent)}”.` : 'At the top of your library.'}
      value={name}
      onChangeText={(t) => {
        setName(t);
        setError(null);
      }}
      onSubmit={submit}
      submitLabel="Create folder"
      status={error}
      inputProps={{ placeholder: 'Folder name', autoCapitalize: 'sentences' }}
    />
  );
}
