import { GetConversionProposalHandler } from '@finance/application/queries/get-conversion-proposal/get-conversion-proposal.handler';
import { GetProformaHandler } from '@finance/application/queries/get-proforma/get-proforma.handler';
import { ListProformasHandler } from '@finance/application/queries/list-proformas/list-proformas.handler';

export const QueryHandlers = [
  ListProformasHandler,
  GetProformaHandler,
  GetConversionProposalHandler,
];
