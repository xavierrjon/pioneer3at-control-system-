cmake_minimum_required(VERSION 3.10)
project(p2os_teleop)
find_package(ament_cmake REQUIRED)
find_package(rclcpp REQUIRED)
find_package(geometry_msgs REQUIRED)
find_package(std_msgs REQUIRED)
find_package(sensor_msgs REQUIRED)
find_package(tf2_ros REQUIRED)

if(NOT CMAKE_CXX_STANDARD)
  set(CMAKE_CXX_STANDARD 20)
  set(CMAKE_CXX_STANDARD_REQUIRED ON)
endif()

include_directories(
  
)

add_executable(p2os_teleop src/p2os_teleop.cc)

# ROS 2 Lyrical removed ament_target_dependencies(); use imported CMake targets.
target_link_libraries(p2os_teleop
  rclcpp::rclcpp
  geometry_msgs::geometry_msgs
  sensor_msgs::sensor_msgs
)

ament_export_dependencies(geometry_msgs sensor_msgs tf2_ros std_msgs rclcpp)

install(TARGETS p2os_teleop
  RUNTIME DESTINATION lib/${PROJECT_NAME}
)

ament_package()
