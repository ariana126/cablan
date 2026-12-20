import { ProformaStatusMoved } from './proforma-status-moved.event';

/** A void or closed pro-forma was reopened to the status it had before, with a reason. */
export class ProformaReopened extends ProformaStatusMoved {}
