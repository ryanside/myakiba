import {
  arrangeCollection,
  arrangeOrderItems,
  arrangeOrders,
  deleteItems,
  deleteLists,
  dropOnBoard,
  moveMembers,
  refresh,
  testUndoRaces,
} from "../../../../test/locks";

testUndoRaces([
  ["an Order", "a move of Orders in Manual", arrangeOrders],
  ["an Order", "a move of the Collection in Manual", arrangeCollection],
  ["an Order", "a move of its items in Manual", arrangeOrderItems],
  ["an Order", "a drop beside it on the board", dropOnBoard],
  ["an Order", "a delete of its Lists", deleteLists],
  ["an Order", "a delete of its Owned item", deleteItems],
  ["an Order", "a List Member move", moveMembers],
  ["an Order", "an Item Refresh", refresh],
]);
