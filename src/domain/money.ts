/** "₹1,23,456": an amount in rupees, grouped the Indian way. */
export const rupee = (n: number) => `₹${n.toLocaleString('en-IN')}`
