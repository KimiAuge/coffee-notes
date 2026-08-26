// 全局应用状态（保持最小）
export const state = {
  query: '', // 搜索框当前关键字
};

export function setQuery(q) {
  state.query = q;
}
