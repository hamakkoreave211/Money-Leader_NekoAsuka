#include "../app/src/main/cpp/amount_parser.h"
#include <cassert>
#include <iostream>
#include <regex>
#include <string>
#include <random>
#include <vector>
static int64_t original(const std::string& s) {
    static const std::regex grammar("([0-9]+|[0-9]{1,3}(,[0-9]{3})+)");
    if (!std::regex_match(s, grammar)) return -1;
    std::string digits;
    for (char c : s) if (c != ',') digits += c;
    try { auto value = std::stoll(digits); return value <= 999999999 ? value : -1; }
    catch (...) { return -1; }
}
int main() {
    static_assert(ledger::parse_amount("999,999,999", 11) == 999999999);
    static_assert(ledger::parse_amount("0", 1) == 0);
    static_assert(ledger::parse_amount("1,00", 4) == -1);
    static_assert(ledger::parse_amount(u"１", 1) == -1);
    static_assert(ledger::parse_amount(u"1\u00002", 3) == -1);
    const std::vector<std::string> edges={"","0","00000000000000000000000000000001","000,001","0000,100","1,000","999999999","1000000000","1,000,000,000",",100","100,","1,,000","-1","+1","1.0"," 1","1 ","1\n","123,000","1234,000","0,000"};
    for(const auto& s:edges) assert(ledger::parse_amount(s.data(),s.size())==original(s));
    std::mt19937 rng(20261221);
    const std::string alphabet="0123456789,,,x +-";
    for (size_t i=0;i<100000;i++){
        std::string s;const auto n=rng()%50;
        for(size_t j=0;j<n;j++)s+=alphabet[rng()%alphabet.size()];
        assert(ledger::parse_amount(s.data(),s.size())==original(s));
        const int64_t v=static_cast<int64_t>(rng()%1000000000);
        s=std::to_string(v);assert(ledger::parse_amount(s.data(),s.size())==v);
        for(int j=static_cast<int>(s.size())-3;j>0;j-=3)s.insert(j,",");
        assert(ledger::parse_amount(s.data(),s.size())==v);
    }
    std::cout<<"PASS: C++ amount parser, 300000 randomized comparisons and boundary/UTF-16 cases\n";
}
