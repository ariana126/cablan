import { ProformaStatusMoved } from './proforma-status-moved.event';

/** An awaiting pro-forma was approved (`approvalDate` set, `reason` null). */
export class ProformaApproved extends ProformaStatusMoved {}
