import {
  addToLists,
  arrangeCollection,
  arrangeOrders,
  deleteItems,
  deleteLists,
  deleteOrders,
  moveList,
  refresh,
  testUndoRaces,
} from "../../../../test/locks";

testUndoRaces([
  ["Lists", "a move of Orders in Manual", arrangeOrders],
  ["Lists", "a move of the Collection in Manual", arrangeCollection],
  ["Lists", "a delete of its Orders", deleteOrders],
  ["Lists", "a delete of its Collection Items", deleteItems],
  ["Lists", "an Item Refresh", refresh],
  ["List Members", "a delete of its Orders", deleteOrders],
  ["List Members", "a delete of their List", deleteLists],
  ["List Members", "a List move", moveList],
  ["List Members", "an add to their List", addToLists],
  ["List Members", "an Item Refresh", refresh],
]);
