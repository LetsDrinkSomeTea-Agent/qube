'use client';

import type { ContainerInfo } from '@/types/container';
import { DataTable } from './data-table';
import columnDefinitions from './columns';
import { Card, CardContent, CardTitle } from '../ui/card';

export function ContainerList({ containers }: { containers: ContainerInfo[] }) {
  return (
    <Card>
      <CardTitle className="pl-4 pb-2 border-b">Containers</CardTitle>
      <CardContent>
        <DataTable data={containers} columns={columnDefinitions} />
      </CardContent>
    </Card>
  );
}
