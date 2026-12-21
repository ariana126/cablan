/** One customer's account page (area 4, design §5.4), by the customer's detail code. */
export class GetCustomerAccountQuery {
  constructor(public readonly detailCode: string) {}
}
