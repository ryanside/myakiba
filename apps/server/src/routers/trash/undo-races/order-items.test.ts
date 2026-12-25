import {
  arrangeCollection,
  arrangeOrderItems,
  arrangeOrders,
  deleteItems,
  deleteLists,
  deleteOrders,
  fillOrders,
  refresh,
  testUndoRaces,
} from "../../../../test/locks";

testUndoRaces([
  ["Order Items", "a delete of their Orders", deleteOrders],
  ["Order Items", "a delete of an Owned one", deleteItems],
  ["Order Items", "a delete of their Lists", deleteLists],
  ["Order Items", "a fill of their Orders", fillOrders],
  ["Order Items", "an Item Refresh", refresh],
  ["two Order Items", "a move of Orders in Manual", arrangeOrders],
  ["two Order Items", "a move of the Collection in Manual", arrangeCollection],
  ["two Order Items", "a move of their Order's items in Manual", arrangeOrderItems],
]);
