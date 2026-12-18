/** "₹1,23,456": an amount in rupees, grouped the Indian way. */
export const rupee = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`
