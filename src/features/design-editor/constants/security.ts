export const NODE_ATTRIBUTE = 'data-sb-node';
export const POLICY =
  "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
export const MAX_BYTES = 8 * 1024 * 1024;

export const tags = new Set(
  'html head body title meta style div section article main header footer nav aside address h1 h2 h3 h4 h5 h6 p span a button img hr br input textarea label select option optgroup form fieldset legend ul ol li dl dt dd table caption colgroup col thead tbody tfoot tr th td strong b em i u s small sub sup blockquote pre code figure figcaption details summary progress meter svg g image textpath path rect circle ellipse line polyline polygon text tspan defs lineargradient radialgradient stop clippath mask pattern use symbol marker filter fegaussianblur feoffset feblend fecolormatrix feflood fecomposite femerge femergenode'.split(
    ' ',
  ),
);
export const attributes = new Set(
  'id class style title role lang dir hidden tabindex width height viewbox preserveaspectratio color color-interpolation color-interpolation-filters flood-color flood-opacity lighting-color vector-effect paint-order stroke-miterlimit fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset fill-rule clip-rule d x y x1 y1 x2 y2 cx cy r rx ry points transform opacity fill-opacity stroke-opacity offset stop-color stop-opacity gradientunits gradienttransform spreadmethod fx fy fr patternunits patterncontentunits patterntransform clippathunits maskunits maskcontentunits markerwidth markerheight markerunits refx refy orient filterunits primitiveunits stddeviation in in2 result dx dy mode values operator clip-path mask filter font-family font-size text-anchor dominant-baseline type value placeholder checked disabled readonly selected multiple min max step rows cols name for alt colspan rowspan scope open start reversed low high optimum maxlength'.split(
    ' ',
  ),
);
