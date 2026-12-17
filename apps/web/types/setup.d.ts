import type { SetupModel } from 'api/src/modules/setup/model';

export type SetupStatus = SetupModel.status;
export type SetupChecks = SetupStatus['checks'];
export type CheckName = keyof SetupChecks;
export type CheckState = SetupModel.checkState;
export type Reachability = SetupModel.reachability;
export type SetupUpdateRequest = SetupModel.updateBody;
