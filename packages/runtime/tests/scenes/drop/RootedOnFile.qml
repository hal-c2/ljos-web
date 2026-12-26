import QtQuick
import Shop

// A site's shell that is a use of a file built on a block: the id is the
// one the shell gives, not the file's own. The import is for the visitor,
// whose shell may use what the site's own imports.
BigBasket {
    id: basket
}
