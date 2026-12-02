/* eslint-env jest */
// LoaderKit is a native view: under Jest it draws a plain View with the same props.
const React = require('react');
const { View } = require('react-native');

function LoaderKitView(props) {
  return React.createElement(View, { testID: 'loader-kit', ...props });
}

module.exports = {
  __esModule: true,
  default: LoaderKitView,
  LoaderKitView,
  LoaderKitProgress: LoaderKitView,
  BUILTIN_INDICATOR_NAMES: [],
};
