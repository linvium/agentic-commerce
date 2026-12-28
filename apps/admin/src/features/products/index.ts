// The public surface of the products feature (FE-02).
export { ProductsPage, ProductsTrashPage } from './pages/products-page';
export { ProductCreatePage } from './pages/product-create-page';
export { ProductPage } from './pages/product-page';
export { ProductPendingPage } from './pages/product-pending-page';
export { ProductEditorPage } from './pages/product-editor-page';
export { VariantPage } from './pages/variant-page';
export { productMessages } from './lib/messages';
export { editorMessages } from './lib/editor-messages';
export { variantMessages } from './lib/variant-messages';
export { productQuery, variantQuery } from './api/queries';
export { mapProductFilters } from './lib/catalog-filter';
// The attribute values of an owner in its form (F06 §12.4), shared with the page editor.
export {
  attributeEntries,
  draftsOf,
  sendAttributes,
  withDraft,
  type AttributeDrafts,
} from './lib/attribute-values';
export { productsList } from './lib/products-list';
export { productsTrashList } from './lib/products-list';
