import { importTypes } from '@rancher/auto-import';
import { IPlugin } from '@shell/core/types';
import { product, pages } from './product';

// Init the package
export default function(plugin: IPlugin): void {
  // Auto-import model, detail, edit from the folders
  importTypes(plugin);

  // Provide plugin metadata from package.json
  plugin.metadata = require('./package.json');

  // Product Registration API (Rancher >= 2.15)
  plugin.addProduct(product, pages);
}
