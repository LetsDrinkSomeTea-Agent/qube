import type { ContainerModel } from 'api/src/modules/container/model';

/** Ein Server, wie ihn die API liefert (GET /container/list, GET /container/:id). */
export type ContainerInfo = ContainerModel.containerInfo;
