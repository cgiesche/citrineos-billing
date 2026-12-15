/** The employer an Assignment names; both are empty where it names none. */
export type Employer = { employerName: string; employerAddress: string }

/**
 * From whom and to whom a Charging Receipt is addressed (ADR 0012). It is
 * derived from the parties and stored nowhere: with an employer the Customer
 * submits the Charging Receipt to the employer, without one the Operator
 * hands it to the Customer. The issuer is the Operator either way.
 */
export type ReceiptAddressing<Issuer, Customer> =
  | { to: 'customer'; sender: Issuer; recipient: Customer }
  | { to: 'employer'; sender: Customer; recipient: { name: string; address: string } }

export function receiptAddressing<Issuer, Customer>(
  parties: { issuer: Issuer; customer: Customer } & Employer,
): ReceiptAddressing<Issuer, Customer> {
  const { issuer, customer, employerName, employerAddress } = parties
  return employerName === '' && employerAddress === ''
    ? { to: 'customer', sender: issuer, recipient: customer }
    : {
        to: 'employer',
        sender: customer,
        recipient: { name: employerName, address: employerAddress },
      }
}
