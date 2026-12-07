import { DeleteManufacturingInstructionHandler } from '@manufacturing-instructions/application/commands/delete-manufacturing-instruction/delete-manufacturing-instruction.handler';
import { DeleteStandardBomHandler } from '@manufacturing-instructions/application/commands/delete-standard-bom/delete-standard-bom.handler';
import { EditManufacturingInstructionHandler } from '@manufacturing-instructions/application/commands/edit-manufacturing-instruction/edit-manufacturing-instruction.handler';
import { EditStandardBomHandler } from '@manufacturing-instructions/application/commands/edit-standard-bom/edit-standard-bom.handler';
import { RegisterManufacturingInstructionHandler } from '@manufacturing-instructions/application/commands/register-manufacturing-instruction/register-manufacturing-instruction.handler';
import { RegisterStandardBomHandler } from '@manufacturing-instructions/application/commands/register-standard-bom/register-standard-bom.handler';

export const CommandHandlers = [
  // manufacturing instructions
  RegisterManufacturingInstructionHandler,
  EditManufacturingInstructionHandler,
  DeleteManufacturingInstructionHandler,
  // standard BOMs
  RegisterStandardBomHandler,
  EditStandardBomHandler,
  DeleteStandardBomHandler,
];
