'use client';

import { useState } from 'react';
import { IconTrash } from '@tabler/icons-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';

interface DeleteContainerDialogProps {
  containerName: string;
  disabled: boolean;
  loading: boolean;
  /** Daten liegen in einem qube-Volume (nur dann kann die API sie mitlöschen). */
  canRemoveData: boolean;
  onConfirm: (removeData: boolean) => void;
}

export function DeleteContainerDialog({
  containerName,
  disabled,
  loading,
  canRemoveData,
  onConfirm,
}: DeleteContainerDialogProps) {
  const [removeData, setRemoveData] = useState(false);

  return (
    <AlertDialog onOpenChange={() => setRemoveData(false)}>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={disabled}>
          {!loading ? <IconTrash className="w-4 h-4 text-red-500" /> : <Spinner />}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Container löschen?</AlertDialogTitle>
          <AlertDialogDescription>
            „{containerName}“ wird entfernt. Das lässt sich nicht rückgängig machen.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {canRemoveData && (
          <div className="flex items-center gap-2">
            <Checkbox
              id="remove-data"
              checked={removeData}
              onCheckedChange={(checked) => setRemoveData(checked === true)}
            />
            <Label htmlFor="remove-data">Serverdaten ebenfalls löschen</Label>
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Abbrechen</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => onConfirm(canRemoveData && removeData)}
          >
            Löschen
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
