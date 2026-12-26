/** One page of a list endpoint (api-specification.md). */
export interface Page<Item> {
  items: Item[];
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}
