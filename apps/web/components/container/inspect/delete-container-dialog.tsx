'use client';

import { useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';

interface DeleteContainerDialogProps {
  containerName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Daten liegen in einem qube-Volume (nur dann kann die API sie mitlöschen). */
  canRemoveData: boolean;
  onConfirm: (removeData: boolean) => void;
}

/** Bestätigung zum Löschen; der Auslöser (Knopf oder Menüeintrag) gehört dem Aufrufer. */
export function DeleteContainerDialog({
  containerName,
  open,
  onOpenChange,
  canRemoveData,
  onConfirm,
}: DeleteContainerDialogProps) {
  const [removeData, setRemoveData] = useState(false);

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        setRemoveData(false);
        onOpenChange(next);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete container?</AlertDialogTitle>
          <AlertDialogDescription>
            “{containerName}” will be removed. This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {canRemoveData && (
          <div className="flex items-center gap-2">
            <Checkbox
              id="remove-data"
              checked={removeData}
              onCheckedChange={(checked) => setRemoveData(checked === true)}
            />
            <Label htmlFor="remove-data">Also delete server data and all backups</Label>
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => onConfirm(canRemoveData && removeData)}
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
